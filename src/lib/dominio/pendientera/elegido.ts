import { loHizoQuienMira, type Actos } from "./propio";

/**
 * Lo elegido en el modo pendientes: lo que recibe el siguiente toque, Intro o N. Una sola regla para
 * teléfono, iPad y computadora:
 *
 *  · Si lo que hizo quien mira no se completó (canceló, no hubo red, lo rechazó la base, lo deshizo),
 *    lo elegido es otra vez ese mismo pendiente.
 *  · Si lo elegido cambió sin que lo tocara (otra persona lo cerró, egresó, entró un prioritario), queda
 *    suelto: nada actúa sobre otro paciente hasta que la persona lo escoja.
 *  · Su propio «Hecho», «No ahora» o «Empezar» sí pasa al que sigue, sin toques de más.
 *
 * Va por id, nunca por lugar. Puro.
 */
export interface Objetivo {
  clave: string;
  pacientes: readonly string[];
  /** Lo que quien mira ya tenía hecho en cada uno de sus pendientes. */
  actos: Actos;
  /** Desde cuándo lo lleva quien mira. */
  tomadoEn?: string | null;
}
export interface Elegido extends Objetivo {
  /** Dónde estaba, para seguir de ahí. */
  lugar: number;
  /** Cambió solo: espera a que la persona escoja. */
  suelto: boolean;
  /** Cómo llegó a ser este. */
  como: "propio" | "solo" | "vuelve" | "escogido";
  /** Los que había. */
  habia: readonly string[];
  /** Los que quien mira dio por hechos desde aquí: pueden volver. */
  dados: readonly Objetivo[];
  ultimaToma: string;
}
export interface QuienMira {
  actosDe: (pendienteId: string) => readonly string[];
  /** Lo último que tomó con «Empezar». */
  ultimaToma: string;
}

const NADA = { clave: "", pacientes: [], actos: {}, lugar: 0, suelto: true, como: "solo" } as const;
const iguales = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const situar = (
  ahora: readonly Objetivo[],
  n: number,
  resto: Pick<Elegido, "suelto" | "como" | "dados" | "ultimaToma">,
): Elegido => ({ ...ahora[n], lugar: n, habia: ahora.map((o) => o.clave), ...resto });

/** Al entrar. */
export function primerElegido(ahora: readonly Objetivo[], { ultimaToma }: QuienMira): Elegido {
  if (!ahora.length) return { ...NADA, habia: [], dados: [], ultimaToma };
  return situar(ahora, 0, { suelto: false, como: "propio", dados: [], ultimaToma });
}

/** La persona lo escogió. */
export const escogido = (antes: Elegido, ahora: readonly Objetivo[], n: number): Elegido =>
  ahora[n]
    ? situar(ahora, n, { suelto: false, como: "escogido", dados: [], ultimaToma: antes.ultimaToma })
    : antes;

/** Al deshacer, el pendiente vuelve con otro id, pero al mismo paciente y a la misma tanda. */
const esElMismo = (a: Objetivo, b: Objetivo) =>
  a.clave === b.clave ||
  (!!a.tomadoEn && a.tomadoEn === b.tomadoEn && iguales(a.pacientes, b.pacientes));

/** Con la lista de ahora. Devuelve el mismo objeto si nada cambió. */
export function siguienteElegido(
  antes: Elegido,
  ahora: readonly Objetivo[],
  quien: QuienMira,
): Elegido {
  const { ultimaToma } = quien;
  const deLosMismos = (o: Objetivo) => o.pacientes.every((p) => antes.pacientes.includes(p));

  const vuelve = ahora.findIndex(
    (o) => !antes.habia.includes(o.clave) && antes.dados.some((d) => esElMismo(d, o)),
  );
  if (vuelve >= 0)
    return situar(ahora, vuelve, {
      suelto: false,
      como: "vuelve",
      dados: antes.dados.filter((d) => !esElMismo(d, ahora[vuelve])),
      ultimaToma,
    });

  const n = ahora.findIndex((o) => o.clave === antes.clave);
  if (n >= 0) {
    const sigue = situar(ahora, n, {
      suelto: antes.suelto || !deLosMismos(ahora[n]),
      como: antes.como,
      dados: antes.dados,
      ultimaToma,
    });
    return iguales(sigue, antes) ? antes : sigue;
  }

  const mio = loHizoQuienMira(antes.actos, quien.actosDe);
  const { clave, pacientes, actos, tomadoEn } = antes;
  const dados = mio ? [...antes.dados, { clave, pacientes, actos, tomadoEn }] : antes.dados;
  if (!ahora.length) {
    // Al corriente: lo que llegue después llega solo.
    const nada: Elegido = { ...NADA, habia: [], dados, ultimaToma };
    return iguales(nada, antes) ? antes : nada;
  }
  const lugar = Math.min(antes.lugar, ahora.length - 1);
  const recienTomado = (ahora[lugar].tomadoEn ?? "") > antes.ultimaToma;
  return situar(ahora, lugar, {
    suelto: !recienTomado && (antes.suelto || !(mio || deLosMismos(ahora[lugar]))),
    como: mio || recienTomado ? "propio" : "solo",
    dados,
    ultimaToma,
  });
}
