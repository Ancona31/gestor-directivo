import { loHizoQuienMira, type Actos } from "./propio";

/**
 * Lo elegido en el modo pendientes: lo que recibe el siguiente toque, Intro o N. Una sola regla para
 * teléfono, iPad y computadora:
 *
 *  · Si lo que hizo quien mira no se completó (canceló, no hubo red, lo rechazó la base, lo deshizo),
 *    lo elegido es otra vez ese mismo pendiente.
 *  · Si lo elegido cambió sin que lo tocara (otra persona lo cerró, egresó, entró un prioritario), queda
 *    suelto: nada actúa sobre otro paciente hasta que la persona lo escoja.
 *  · Su propio «Hecho», «No ahora» o «Empezar» sí pasa al que sigue, sin toques de más. Propio es lo que
 *    tocó en esta pantalla (`propio.ts`): lo que hizo con el mismo enlace en otro aparato es cambio ajeno,
 *    también si solo cambia el botón («Empezar» por «Hecho») del mismo paciente.
 *
 *  · «Empezar» abre en el primero de lo que se tocó. Si alguien lo cerró en ese momento, abre en otro
 *    paciente: también espera a que lo escoja.
 *
 * Va por id, nunca por lugar. Puro.
 */
export interface Objetivo {
  clave: string;
  pacientes: readonly string[];
  /** Lo que dice su botón: puede cambiar sin que cambie el pendiente («Voy yo» por «Hecho»). */
  boton?: string;
  /** Lo que quien mira ya había hecho aquí con cada uno de sus pendientes. */
  actos: Actos;
  /** Desde cuándo lo lleva quien mira. */
  tomadoEn?: string | null;
  /** El paciente en que debía abrir el «Empezar» que se tocó aquí. */
  abria?: string;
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
  /** El que se fue sin saberse que era suyo: si después consta que sí, no hay que escoger. */
  perdido: Objetivo | null;
  ultimaToma: string;
}
export interface QuienMira {
  actosDe: (pendienteId: string) => readonly string[];
  /** Lo último que tomó con «Empezar», en cualquier aparato. */
  ultimaToma: string;
}

const NADA = {
  clave: "",
  pacientes: [],
  actos: {},
  lugar: 0,
  suelto: true,
  como: "solo",
  perdido: null,
} as const;
const iguales = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const situar = (
  ahora: readonly Objetivo[],
  n: number,
  resto: Pick<Elegido, "suelto" | "como" | "dados" | "ultimaToma"> & Partial<Elegido>,
): Elegido => ({
  ...ahora[n],
  lugar: n,
  habia: ahora.map((o) => o.clave),
  perdido: null,
  ...resto,
});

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

const soloObjetivo = ({ clave, pacientes, actos, tomadoEn }: Objetivo): Objetivo => ({
  clave,
  pacientes,
  actos,
  tomadoEn,
});
/** Lo empezó en esta pantalla. */
const tomadoAqui = (o: Objetivo) =>
  Object.values(o.actos).some((actos) => actos.includes(`tomado:${o.tomadoEn}`));

/** Es la tanda que empezó, pero abrió en otro paciente. */
const abrioEnOtro = (o: Objetivo) => !!o.abria && !o.pacientes.includes(o.abria);

/** Con la lista de ahora. Devuelve el mismo objeto si nada cambió. */
export function siguienteElegido(
  previo: Elegido,
  ahora: readonly Objetivo[],
  quien: QuienMira,
): Elegido {
  const { ultimaToma } = quien;
  // La lectura llegó antes que la respuesta de lo que se tocó aquí: sí era suyo.
  const antes: Elegido =
    previo.perdido && loHizoQuienMira(previo.perdido.actos, quien.actosDe)
      ? {
          ...previo,
          suelto: !previo.clave,
          como: "propio",
          dados: [...previo.dados, previo.perdido],
          perdido: null,
        }
      : previo;
  const tomadoEnOtraPantalla = (o: Objetivo) =>
    !!o.tomadoEn && o.tomadoEn !== antes.tomadoEn && !tomadoAqui(o);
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
    const ajeno = tomadoEnOtraPantalla(ahora[n]);
    const sigue = situar(ahora, n, {
      suelto:
        antes.suelto ||
        !deLosMismos(ahora[n]) ||
        ajeno ||
        // Se supo después de la lectura que la tanda era suya.
        (antes !== previo && abrioEnOtro(ahora[n])),
      como: antes.como,
      dados: antes.dados,
      perdido: ajeno && !antes.suelto ? soloObjetivo(antes) : antes.perdido,
      ultimaToma,
    });
    return iguales(sigue, previo) ? previo : sigue;
  }

  const mio = loHizoQuienMira(antes.actos, quien.actosDe);
  const dados = mio ? [...antes.dados, soloObjetivo(antes)] : antes.dados;
  // Si ya estaba suelto por otro, esperar a que escoja.
  const perdido = mio || antes.suelto ? null : soloObjetivo(antes);
  if (!ahora.length) {
    // Al corriente: lo que llegue después llega solo.
    const nada: Elegido = {
      ...NADA,
      habia: [],
      dados,
      perdido: antes.clave ? perdido : antes.perdido,
      ultimaToma,
    };
    return iguales(nada, previo) ? previo : nada;
  }
  const lugar = Math.min(antes.lugar, ahora.length - 1);
  const o = ahora[lugar];
  const recienTomado = (o.tomadoEn ?? "") > antes.ultimaToma && tomadoAqui(o);
  if (recienTomado && abrioEnOtro(o))
    return situar(ahora, lugar, { suelto: true, como: "solo", dados, ultimaToma });
  return situar(ahora, lugar, {
    suelto:
      !recienTomado && (antes.suelto || !(mio || (deLosMismos(o) && !tomadoEnOtraPantalla(o)))),
    como: mio || recienTomado ? "propio" : "solo",
    dados,
    perdido: recienTomado ? null : perdido,
    ultimaToma,
  });
}
